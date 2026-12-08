/**
 * Bane no Auth quem já estava desligado, e reconcilia daí em diante.
 *
 * USO (de dentro de `backend/`):
 *   npx tsx scripts/banir-desligados.ts             # dry-run: só lista
 *   npx tsx scripts/banir-desligados.ts --aplicar   # ⚠️ bloqueia o acesso
 *
 * SEM `--aplicar` NADA MUDA. Tirar o acesso de alguém por engano é o tipo de
 * erro que só aparece quando a pessoa liga reclamando.
 *
 * POR QUE ELE EXISTE:
 *   A migration 0050 faz `current_papel()` devolver NULL para quem saiu, e o
 *   `desligarPrestador` passou a banir a conta na hora. Mas nenhum dos dois
 *   alcança quem JÁ tinha sido desligado antes: a linha em `desligamentos`
 *   existia e a conta no Auth continuava ativa, sem banimento. SQL não fala com
 *   o GoTrue, então a retroação tem que ser por aqui.
 *
 * TAMBÉM SERVE DE RECONCILIAÇÃO:
 *   É idempotente e compara os dois lados — quem tem linha de desligamento e
 *   quem está banido no Auth. Rodar de novo mostra se algum desligamento
 *   escapou do banimento (por exemplo, se o `updateUserById` falhou depois de a
 *   linha já ter sido gravada) e se alguém está banido SEM desligamento, que é
 *   o inverso e também merece um olhar.
 */
import { supabaseAdmin } from '../src/config/supabaseAdmin'

const APLICAR = process.argv.includes('--aplicar')

/** 876000h ≈ 100 anos: é como o Supabase expressa "sem prazo". */
const SEM_PRAZO = '876000h'

interface Pessoa {
  id: string
  nome: string | null
  email: string | null
  banido: boolean
}

async function carregarUsuarios(): Promise<Map<string, { email: string | null; banido: boolean }>> {
  const mapa = new Map<string, { email: string | null; banido: boolean }>()
  for (let pagina = 1; pagina <= 20; pagina++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      // `banned_until` no passado é banimento vencido — conta liberada.
      const ate = (u as { banned_until?: string | null }).banned_until ?? null
      mapa.set(u.id, {
        email: u.email ?? null,
        banido: ate != null && new Date(ate) > new Date(),
      })
    }
    if (data.users.length < 200) break
  }
  return mapa
}

async function main() {
  const [{ data: desligamentos, error }, { data: perfis }, { data: convites, error: erroConvites }] =
    await Promise.all([
      supabaseAdmin.from('desligamentos').select('user_id, data, motivo'),
      supabaseAdmin.from('profiles').select('id, nome'),
      // Quem está RESPONDENDO a pesquisa de desligamento (0117) ainda não pode
      // ser banido: o acesso dela cai no encerramento, pela própria pesquisa.
      supabaseAdmin
        .from('convites_saida')
        .select('user_id')
        .is('concluido_em', null)
        .is('revogado_em', null),
    ])
  if (error) throw error
  if (erroConvites) throw erroConvites

  const nomePorId = new Map((perfis ?? []).map((p) => [p.id as string, p.nome as string | null]))
  const respondendo = new Set((convites ?? []).map((c) => c.user_id as string))
  const usuarios = await carregarUsuarios()

  const desligados: Pessoa[] = (desligamentos ?? []).map((d) => {
    const u = usuarios.get(d.user_id as string)
    return {
      id: d.user_id as string,
      nome: nomePorId.get(d.user_id as string) ?? null,
      email: u?.email ?? null,
      banido: u?.banido ?? false,
    }
  })

  const idsDesligados = new Set(desligados.map((d) => d.id))
  const banidosSemDesligamento = [...usuarios.entries()]
    .filter(([id, u]) => u.banido && !idsDesligados.has(id))
    .map(([id, u]) => ({ id, email: u.email }))

  const comPesquisaPendente = desligados.filter((d) => !d.banido && respondendo.has(d.id))
  const aBanir = desligados.filter((d) => !d.banido && !respondendo.has(d.id))
  const jaBanidos = desligados.filter((d) => d.banido)

  if (comPesquisaPendente.length > 0) {
    console.log('\nCom a pesquisa de desligamento em aberto (o acesso cai quando ela encerrar):')
    for (const p of comPesquisaPendente) {
      console.log(`   • ${(p.nome ?? '(sem nome)').slice(0, 38).padEnd(40)} ${p.email ?? ''}`)
    }
  }

  console.log(`\n${'═'.repeat(88)}`)
  console.log(APLICAR ? '  APLICANDO — vai bloquear o acesso' : '  DRY-RUN — nada será alterado')
  console.log('═'.repeat(88))
  console.log(`\nDesligados registrados: ${desligados.length}`)
  console.log(`  já sem acesso:      ${jaBanidos.length}`)
  console.log(`  ainda COM acesso:   ${aBanir.length}`)

  if (aBanir.length > 0) {
    console.log('\nEstes ainda conseguem entrar:')
    for (const p of aBanir) {
      console.log(`   • ${(p.nome ?? '(sem nome)').slice(0, 38).padEnd(40)} ${p.email ?? ''}`)
    }
  }

  if (banidosSemDesligamento.length > 0) {
    console.log('\n⚠️ Banidos SEM linha de desligamento (o inverso — confira se é intencional):')
    for (const u of banidosSemDesligamento) console.log(`   • ${u.email ?? u.id}`)
  }

  if (!APLICAR) {
    console.log('\nDry-run: ninguém foi bloqueado. Para valer, rode com --aplicar.\n')
    return
  }

  if (aBanir.length === 0) {
    console.log('\nNada a fazer: todo desligado já está sem acesso.\n')
    return
  }

  console.log('\nBloqueando…')
  let ok = 0
  for (const p of aBanir) {
    const { error: erro } = await supabaseAdmin.auth.admin.updateUserById(p.id, {
      ban_duration: SEM_PRAZO,
    })
    if (erro) {
      console.log(`   ✗ ${p.nome ?? p.id}: ${erro.message}`)
      continue
    }
    ok++
    console.log(`   ✓ ${p.nome ?? p.id}`)
  }
  console.log(`\nBloqueados: ${ok}/${aBanir.length}\n`)
}

main().catch((e) => {
  console.error('\nFalhou:', e)
  process.exit(1)
})
