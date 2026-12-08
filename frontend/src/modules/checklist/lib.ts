import type { LucideIcon } from 'lucide-react'
import {
  Archive,
  CalendarDays,
  Check,
  Download,
  File,
  Heart,
  KeyRound,
  Laptop,
  Link,
  Mail,
  Monitor,
  PenLine,
  Pencil,
  Phone,
  Table,
  User,
  UserMinus,
  Users,
  Wallet,
} from 'lucide-react'

/** Checklists do RH (0121) — tipos e regras puras da tela. Espelham o service. */

export interface ChecklistItem {
  id: string
  checklist_id: string
  posicao: number
  texto: string
  icone: string
  feito_em: string | null
  feito_por: string | null
  feito_por_nome: string | null
  created_at: string
}

export interface Checklist {
  id: string
  titulo: string
  modelo: string | null
  responsavel_id: string | null
  responsavel_nome: string | null
  posicao: number
  criado_por: string | null
  created_at: string
  updated_at: string
  itens: ChecklistItem[]
}

export interface ChecklistModelo {
  id: string
  nome: string
  itens: { texto: string; icone: string }[]
  posicao: number
}

export interface Responsavel {
  id: string
  nome: string | null
  /** Para a lista mostrar "Nome · Setor", como toda lista de pessoas do portal. */
  setor?: string | null
}

export interface PainelDeChecklists {
  checklists: Checklist[]
  modelos: ChecklistModelo[]
  responsaveis: Responsavel[]
}

/**
 * Os ícones de item — os mesmos de `ICONES` no service, que recusa o resto.
 * Ícone desconhecido (de uma versão futura) cai no de "feito".
 */
export const ICONES_DO_ITEM: Record<string, { icone: LucideIcon; rotulo: string }> = {
  check: { icone: Check, rotulo: 'Tarefa' },
  mail: { icone: Mail, rotulo: 'E-mail' },
  pencil: { icone: Pencil, rotulo: 'Preencher' },
  user: { icone: User, rotulo: 'Pessoa' },
  users: { icone: Users, rotulo: 'Grupo' },
  'user-minus': { icone: UserMinus, rotulo: 'Desligamento' },
  heart: { icone: Heart, rotulo: 'Saúde' },
  file: { icone: File, rotulo: 'Documento' },
  table: { icone: Table, rotulo: 'Planilha' },
  monitor: { icone: Monitor, rotulo: 'Sistema' },
  download: { icone: Download, rotulo: 'Baixar' },
  signature: { icone: PenLine, rotulo: 'Assinatura' },
  key: { icone: KeyRound, rotulo: 'Acesso' },
  calendar: { icone: CalendarDays, rotulo: 'Agenda' },
  link: { icone: Link, rotulo: 'Link' },
  laptop: { icone: Laptop, rotulo: 'Equipamento' },
  wallet: { icone: Wallet, rotulo: 'Pagamento' },
  archive: { icone: Archive, rotulo: 'Arquivo' },
  phone: { icone: Phone, rotulo: 'Telefone' },
}

export const iconeDoItem = (nome: string): LucideIcon => (ICONES_DO_ITEM[nome] ?? ICONES_DO_ITEM.check).icone

export function progresso(c: Checklist): { feitos: number; total: number } {
  return { feitos: c.itens.filter((i) => i.feito_em != null).length, total: c.itens.length }
}

/** '2026-10-14T13:12:00Z' → '14/10/2026, 10:12' (no fuso do navegador). */
export function quando(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function esc(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Abre a impressão do checklist numa janela própria — de lá o navegador também
 * salva em PDF. `false` quando o navegador bloqueou a janela.
 */
export function imprimirChecklist(c: Checklist, impressoPor: string | null): boolean {
  const { feitos, total } = progresso(c)
  const linhas = c.itens
    .map(
      (item, i) => `<tr class="${item.feito_em ? 'feito' : ''}">
        <td class="num">${i + 1}</td>
        <td class="caixa">${item.feito_em ? '☑' : '☐'}</td>
        <td>${esc(item.texto)}</td>
        <td>${item.feito_em ? esc(item.feito_por_nome ?? '—') : ''}</td>
        <td class="quando">${item.feito_em ? quando(item.feito_em) : ''}</td>
      </tr>`,
    )
    .join('')

  const html = `
    <meta charset="utf-8" />
    <title>Checklist — ${esc(c.titulo)}</title>
    <style>
      body { font-family: Arial, Helvetica, sans-serif; color: #2b2b2b; font-size: 12px; margin: 32px; }
      h1 { font-size: 18px; margin: 0; }
      .sub { color: #5b5f6b; margin: 4px 0 16px; line-height: 1.5; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #c7ceea; padding: 6px 8px; text-align: left; vertical-align: top; }
      th { background: #eaeef8; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
      td.num { width: 28px; text-align: right; color: #5b5f6b; }
      td.caixa { width: 24px; text-align: center; font-size: 15px; }
      td.quando { white-space: nowrap; }
      tr.feito td:nth-child(3) { color: #5b5f6b; }
      .ass { display: flex; gap: 60px; margin-top: 64px; }
      .ass div { flex: 1; border-top: 1px solid #2b2b2b; padding-top: 6px; text-align: center; }
      @media print { body { margin: 16mm; } }
    </style>
    <h1>BRL · Checklist — ${esc(c.titulo)}</h1>
    <p class="sub">
      Responsável: ${esc(c.responsavel_nome ?? 'sem responsável')}${c.modelo ? ` · Modelo: ${esc(c.modelo)}` : ''}<br />
      ${feitos} de ${total} ${total === 1 ? 'item concluído' : 'itens concluídos'} · Impresso em ${quando(new Date().toISOString())}${impressoPor ? ` por ${esc(impressoPor)}` : ''}
    </p>
    <table>
      <thead><tr><th>#</th><th></th><th>Item</th><th>Marcado por</th><th>Em</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="5">Sem itens.</td></tr>'}</tbody>
    </table>
    <div class="ass">
      <div>Responsável</div>
      <div>Data</div>
    </div>
  `
  const janela = window.open('', '_blank')
  if (!janela) return false
  janela.document.write(html)
  janela.document.close()
  janela.focus()
  janela.print()
  return true
}
