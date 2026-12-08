/**
 * Importa as pessoas da BRL: cria a conta, o perfil e a ficha de cada uma.
 *
 * USO (de dentro de `backend/`):
 *   npx tsx scripts/importar-pessoas.ts                      # dry-run (padrão)
 *   ENV_FILE=.env.supabase-local npx tsx scripts/importar-pessoas.ts --aplicar
 *   npx tsx scripts/importar-pessoas.ts --aplicar             # ⚠️ PRODUÇÃO
 *
 * SEM `--aplicar` NADA É ESCRITO. É de propósito: o script grava CPF, conta
 * bancária e dado de saúde de gente real, e um engano aqui não se desfaz com
 * ctrl+Z.
 *
 * SENHA: a data de nascimento (DDMMAAAA), gravada como PROVISÓRIA. No primeiro
 * acesso a pessoa é obrigada a criar a própria senha — é o gate das migrations
 * 0029/0030. Ninguém fica com a data de nascimento como senha permanente.
 *
 * IDEMPOTENTE: e-mail que já tem conta é pulado, não sobrescrito. Rodar duas
 * vezes não duplica nem estraga o que já está lá.
 */

import { supabaseAdmin } from '../src/config/supabaseAdmin'
import { senhaDeNascimento } from '../src/lib/documento'
import {
  dataDaPlanilha,
  dataPtBr,
  setorCanonico,
  valorMensal,
} from '../../frontend/src/shared/lib/importacao'
import { carregarPessoas, chaveNome, datasBrutas, type Pessoa } from './fontes-pessoas'

const APLICAR = process.argv.includes('--aplicar')

/**
 * As três fontes vêm por variável de ambiente, e NENHUMA está no repositório:
 * as duas primeiras carregam CPF, conta bancária e dado de saúde de gente real.
 * Versionar isso seria trocar o RLS do banco por um `git clone`.
 *
 *   PLANILHA   — o .xlsx que o RH exporta
 *   FICHAS_LS  — `localStorage['brlrh:fichas']` do protótipo, salvo em .json
 *   FICHAS_JSON— `fonte/fichas.json` do repositório do protótipo
 */
function exigir(nome: string): string {
  const v = process.env[nome]
  if (!v) {
    throw new Error(
      `Falta a variável ${nome}.\n\n` +
        'Exemplo:\n' +
        '  PLANILHA="~/Downloads/Admissão e demissão (3).xlsx" \\\n' +
        '  FICHAS_LS=/tmp/fichas-localstorage.json \\\n' +
        '  FICHAS_JSON=~/Downloads/Conexao-RH-BRL/fonte/fichas.json \\\n' +
        '  npx tsx scripts/importar-pessoas.ts',
    )
  }
  return v
}

const FONTES = {
  planilha: exigir('PLANILHA'),
  localStorage: exigir('FICHAS_LS'),
  fichasJson: exigir('FICHAS_JSON'),
}

/** Dias de validade da senha provisória — o mesmo prazo do autocadastro. */
const DIAS_SENHA_PROVISORIA = 15

interface Preparada extends Pessoa {
  nascimentoIso: string | null
  contratoIso: string | null
  valorNumero: number | null
  valorObservacao: string | null
  papel: 'colaborador' | 'lider'
  liderDoSetor: string | null
}

function prepararTodas(): Preparada[] {
  const pessoas = carregarPessoas(FONTES)
  const datas = datasBrutas(FONTES)

  return pessoas.map((p) => {
    const d = datas.get(chaveNome(p.nome))
    const v = valorMensal(p.valorBruto)
    return {
      ...p,
      // "CS" da planilha vira "Customer Success" — senão as 6 pessoas ficam
      // fora da squad Abelha e sem gestor, em silêncio.
      setor: setorCanonico(p.setor),
      // A planilha primeiro (serial do Excel), o protótipo depois (dd/mm/aaaa).
      nascimentoIso: dataDaPlanilha(d?.nascPlanilha) ?? dataPtBr(d?.nascProto),
      contratoIso: dataDaPlanilha(d?.contratoPlanilha) ?? dataPtBr(d?.contratoProto),
      valorNumero: v.numero,
      valorObservacao: v.observacao,
      papel: 'colaborador',
      liderDoSetor: null,
    }
  })
}

async function main() {
  const todas = prepararTodas()

  // Líder de cada setor sai das squads já cadastradas — é a mesma regra do
  // protótipo (`squadOf`) e é o que faz Folgas e PDI terem quem aprove.
  const { data: squads } = await supabaseAdmin.from('squads').select('setor, lider')
  const liderDoSetor = new Map<string, string>()
  for (const s of (squads ?? []) as { setor: string; lider: string | null }[]) {
    if (s.lider) liderDoSetor.set(chaveNome(s.setor), s.lider)
  }
  const nomesDeLider = new Set([...liderDoSetor.values()].map(chaveNome))

  for (const p of todas) {
    p.papel = nomesDeLider.has(chaveNome(p.nome)) ? 'lider' : 'colaborador'
    p.liderDoSetor = liderDoSetor.get(chaveNome(p.setor)) ?? null
  }

  const comEmail = todas.filter((p) => p.email != null && p.nascimentoIso != null)
  const semEmail = todas.filter((p) => p.email == null)
  const semNascimento = todas.filter((p) => p.email != null && p.nascimentoIso == null)

  console.log(`\n${'═'.repeat(78)}`)
  console.log(APLICAR ? '  APLICANDO — vai escrever no banco' : '  DRY-RUN — nada será escrito')
  console.log(`  Banco: ${process.env.ENV_FILE ?? '.env'}`)
  console.log('═'.repeat(78))
  console.log(`\nAtivos na planilha: ${todas.length}`)
  console.log(`  entram (têm e-mail e nascimento): ${comEmail.length}`)
  console.log(`  fora, sem e-mail:                 ${semEmail.length}`)
  console.log(`  fora, sem nascimento:             ${semNascimento.length}`)

  if (semEmail.length > 0) {
    console.log('\nSem e-mail (não dá para criar conta):')
    for (const p of semEmail) console.log(`   - ${p.nome}`)
  }

  const comObservacao = comEmail.filter((p) => p.valorObservacao != null)
  if (comObservacao.length > 0) {
    console.log('\n⚠️ Valor com texto além do número — só o número entra em `valor_mensal`:')
    for (const p of comObservacao) {
      console.log(`   - ${p.nome}: ${p.valorObservacao!} → ${p.valorNumero ?? 'sem número'}`)
    }
  }

  const semGestor = comEmail.filter((p) => p.liderDoSetor == null && p.papel !== 'lider')
  if (semGestor.length > 0) {
    console.log('\n⚠️ Sem gestor (o setor não tem squad com líder) — apontar pela tela depois:')
    for (const p of semGestor) console.log(`   - ${p.nome} · ${p.setor ?? 'sem setor'}`)
  }

  console.log(`\n${'─'.repeat(78)}`)
  console.log('QUEM ENTRA'.padEnd(34) + 'SETOR'.padEnd(20) + 'PAPEL'.padEnd(12) + 'CAMPOS')
  console.log('─'.repeat(78))
  for (const p of comEmail) {
    const preenchidos = contarPreenchidos(p)
    console.log(
      `${p.nome.slice(0, 32).padEnd(34)}${(p.setor ?? '—').slice(0, 18).padEnd(20)}${p.papel.padEnd(12)}${preenchidos}/28`,
    )
  }
  console.log('─'.repeat(78))

  if (!APLICAR) {
    console.log('\nDry-run: nada foi escrito. Para valer, rode com --aplicar.\n')
    return
  }

  console.log('\nAplicando…\n')
  const criados: string[] = []
  const pulados: string[] = []
  const erros: string[] = []

  // Duas passadas: primeiro todo mundo, depois os gestores. O gestor precisa
  // existir antes de ser apontado, e o líder pode vir depois na lista.
  const idPorNome = new Map<string, string>()

  for (const p of comEmail) {
    try {
      const id = await criarConta(p)
      if (id == null) {
        pulados.push(`${p.nome} (e-mail já cadastrado)`)
        continue
      }
      idPorNome.set(chaveNome(p.nome), id)
      criados.push(p.nome)
    } catch (e) {
      erros.push(`${p.nome}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  for (const p of comEmail) {
    const meuId = idPorNome.get(chaveNome(p.nome))
    const gestorId = p.liderDoSetor ? idPorNome.get(chaveNome(p.liderDoSetor)) : undefined
    if (meuId == null || gestorId == null || meuId === gestorId) continue
    await supabaseAdmin.from('profiles').update({ gestor_id: gestorId }).eq('id', meuId)
  }

  console.log(`\nCriados: ${criados.length}`)
  console.log(`Pulados: ${pulados.length}`)
  for (const s of pulados) console.log(`   - ${s}`)
  if (erros.length > 0) {
    console.log(`\nErros: ${erros.length}`)
    for (const s of erros) console.log(`   ✗ ${s}`)
  }
  console.log()
}

/** Cria conta + profile + ficha. `null` se o e-mail já existir. */
async function criarConta(p: Preparada): Promise<string | null> {
  const senha = senhaDeNascimento(p.nascimentoIso as string)
  if (senha == null) throw new Error('não foi possível derivar a senha do nascimento')

  const { data: criado, error } = await supabaseAdmin.auth.admin.createUser({
    email: p.email as string,
    password: senha,
    email_confirm: true,
    user_metadata: { nome: p.nome },
  })
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return null
    throw error
  }
  const id = criado.user.id

  const expira = new Date()
  expira.setDate(expira.getDate() + DIAS_SENHA_PROVISORIA)

  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      nome: p.nome,
      cargo: p.cargo,
      setor: p.setor,
      papel: p.papel,
      data_contrato: p.contratoIso,
      senha_provisoria: true,
      senha_provisoria_expira_em: expira.toISOString(),
    })
    .eq('id', id)
  if (erroPerfil) throw erroPerfil

  const { error: erroFicha } = await supabaseAdmin.from('fichas').upsert(
    {
      user_id: id,
      email_pessoal: p.email,
      nascimento: p.nascimentoIso,
      genero: p.genero,
      rg: p.rg,
      cpf: p.cpf,
      cnpj: p.cnpj,
      valor_mensal: p.valorNumero,
      banco: p.banco,
      pix: p.pix,
      celular: p.celular,
      fixo: p.fixo,
      emergencia: p.emergencia,
      endereco: p.endereco,
      bairro: p.bairro,
      cep: p.cep,
      familia: p.familia,
      restricao_alimentar: p.restricaoAlimentar,
      recomendacao_medica: p.recomendacaoMedica,
      medicacao: p.medicacao,
      num_calcado: p.numCalcado,
      tam_blusa: p.tamBlusa,
      hobbys: p.hobbys,
      indispensavel: p.indispensavel,
      nao_admite: p.naoAdmite,
    },
    { onConflict: 'user_id' },
  )
  if (erroFicha) throw erroFicha

  return id
}

function contarPreenchidos(p: Preparada): number {
  const campos = [
    p.cargo, p.setor, p.email, p.nascimentoIso, p.contratoIso, p.rg, p.cpf, p.cnpj,
    p.celular, p.fixo, p.pix, p.banco, p.endereco, p.bairro, p.cep, p.familia,
    p.emergencia, p.restricaoAlimentar, p.recomendacaoMedica, p.medicacao,
    p.numCalcado, p.tamBlusa, p.hobbys, p.indispensavel, p.naoAdmite, p.genero,
  ]
  return campos.filter((c) => c != null && String(c).trim() !== '').length +
    (p.valorNumero != null ? 1 : 0) + 1 /* nome, sempre */
}

main().catch((e) => {
  console.error('\nFalhou:', e)
  process.exit(1)
})
