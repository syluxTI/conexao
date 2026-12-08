/**
 * Cria a conta do Ravell Nava — CEO e proprietário da BRL.
 *
 * USO (de dentro de `backend/`):
 *   npx tsx scripts/criar-ravell.ts              # dry-run: mostra e não grava
 *   npx tsx scripts/criar-ravell.ts --aplicar    # ⚠️ ESCREVE EM PRODUÇÃO
 *
 * POR QUE UM SCRIPT E NÃO A TELA
 *   O formulário do RH exige e-mail de acesso, e não existe e-mail dele em
 *   nenhuma das quatro fontes do protótipo — foi por isso que ele ficou de fora
 *   da importação de 2026, junto com outros três.
 *
 * O E-MAIL É UM PLACEHOLDER, E ISSO É PROPOSITAL
 *   O Supabase Auth não cria conta sem e-mail: é a identidade dele. Mas o portal
 *   NÃO depende disso para o login — `loginPorDocumento` acha a pessoa pelo
 *   CNPJ da ficha e só então usa o e-mail do Auth para autenticar. Ou seja: o
 *   Ravell entra com o CNPJ dele e nunca precisa saber que esse endereço
 *   existe.
 *
 *   O domínio é `.invalid`, reservado pela RFC 2606 justamente para isto:
 *   nenhum e-mail sai para ele, e ninguém consegue registrá-lo por engano. Um
 *   `@brleducacao.com.br` inventado pareceria real e poderia colidir com o
 *   endereço verdadeiro no dia em que ele existir.
 *
 *   Quando houver o e-mail de verdade, trocar é um `updateUserById` — o login
 *   por CNPJ continua funcionando igual, porque não depende dele.
 *
 * SENHA: a data de nascimento (DDMMAAAA), gravada como PROVISÓRIA — o mesmo que
 * `importar-pessoas.ts` fez com as outras 40 pessoas. No primeiro acesso o gate
 * das migrations 0029/0030 obriga a criar uma senha própria.
 *
 * DADOS: vêm do protótipo (`fonte/fichas.json`), que é a fonte da importação.
 */

import { supabaseAdmin } from '../src/config/supabaseAdmin'
import { senhaDeNascimento } from '../src/lib/documento'

/** O mesmo prazo do autocadastro e da importação. */
const DIAS_SENHA_PROVISORIA = 7

const RAVELL = {
  nome: 'Ravell Nava',
  // `.invalid` é reservado pela RFC 2606 — ver o cabeçalho.
  email: 'ravell.nava@sem-email.invalid',
  papel: 'cfo', // exibido como "C-Level"; é a chave interna do papel
  cargo: 'CEO',
  setor: 'Diretoria',
  cnpj: '42.325.592/0001-61',
  nascimentoIso: '1985-10-09',
  genero: 'Masculino',
} as const

async function main(): Promise<void> {
  const aplicar = process.argv.includes('--aplicar')

  const senha = senhaDeNascimento(RAVELL.nascimentoIso)
  if (senha == null) throw new Error('não foi possível derivar a senha do nascimento')

  console.log('Conta a criar:')
  console.table([
    { campo: 'nome', valor: RAVELL.nome },
    { campo: 'e-mail (placeholder)', valor: RAVELL.email },
    { campo: 'papel', valor: `${RAVELL.papel} → exibido como C-Level` },
    { campo: 'cargo', valor: RAVELL.cargo },
    { campo: 'setor', valor: RAVELL.setor },
    { campo: 'CNPJ (é o login)', valor: RAVELL.cnpj },
    { campo: 'nascimento', valor: RAVELL.nascimentoIso },
    { campo: 'senha provisória', valor: senha },
  ])

  // Já existe? A busca é por NOME e por CNPJ: e-mail não serve de chave aqui,
  // porque o dele é inventado por este script.
  const { data: perfis, error: erroPerfis } = await supabaseAdmin
    .from('profiles')
    .select('id, nome')
  if (erroPerfis) throw erroPerfis
  const porNome = (perfis ?? []).filter((p) =>
    /ravell|nava/i.test((p.nome as string | null) ?? ''),
  )

  const { data: fichas, error: erroFichas } = await supabaseAdmin.from('fichas').select('user_id, cnpj')
  if (erroFichas) throw erroFichas
  const digitos = RAVELL.cnpj.replace(/\D/g, '')
  const porCnpj = (fichas ?? []).filter(
    (f) => ((f.cnpj as string | null) ?? '').replace(/\D/g, '') === digitos,
  )

  if (porNome.length > 0 || porCnpj.length > 0) {
    console.log('\n⚠️  JÁ EXISTE — nada a fazer.')
    console.log('  por nome:', JSON.stringify(porNome))
    console.log('  por CNPJ:', JSON.stringify(porCnpj))
    return
  }
  console.log('\nNão existe conta com esse nome nem com esse CNPJ.')

  if (!aplicar) {
    console.log('\nDRY-RUN — nada foi escrito. Rode com --aplicar para gravar.')
    return
  }

  const { data: criado, error } = await supabaseAdmin.auth.admin.createUser({
    email: RAVELL.email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome: RAVELL.nome },
  })
  if (error || !criado.user) throw error ?? new Error('createUser não devolveu usuário')
  const id = criado.user.id

  const expira = new Date()
  expira.setDate(expira.getDate() + DIAS_SENHA_PROVISORIA)

  // O trigger handle_new_user já criou o profile; aqui completamos.
  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      nome: RAVELL.nome,
      cargo: RAVELL.cargo,
      setor: RAVELL.setor,
      papel: RAVELL.papel,
      // Sem gestor: ele é o topo do organograma. Não é campo esquecido.
      gestor_id: null,
      senha_provisoria: true,
      senha_provisoria_expira_em: expira.toISOString(),
    })
    .eq('id', id)
  if (erroPerfil) throw erroPerfil

  // A ficha precisa do CNPJ: é por ela que `loginPorDocumento` acha a pessoa.
  // `email_pessoal` fica NULO de propósito — não temos o e-mail dele, e gravar
  // o placeholder aqui faria a ficha afirmar algo falso sobre uma pessoa real.
  const { error: erroFicha } = await supabaseAdmin.from('fichas').upsert(
    {
      user_id: id,
      nascimento: RAVELL.nascimentoIso,
      genero: RAVELL.genero,
      cnpj: RAVELL.cnpj,
      tipo_contrato: 'pj',
    },
    { onConflict: 'user_id' },
  )
  if (erroFicha) throw erroFicha

  console.log('\n✅ Criado.')
  console.log('  id:', id)
  console.log('  entra com o CNPJ', RAVELL.cnpj, 'e a senha', senha)
  console.log('  a senha é provisória: no primeiro acesso ele cria a própria.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
