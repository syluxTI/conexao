import { fireEvent, screen, within } from '@testing-library/react'

function nomeDoMes(ano: number, mes: number): string {
  return new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function nomeDoDia(iso: string): string {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const nome = new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    timeZone: 'UTC',
  })
  return `${dia} de ${nome} de ${ano}`
}

function mesVisto(calendario: ReturnType<typeof within>): number {
  const texto = calendario.getByRole('heading').textContent ?? ''
  const ano = Number(texto.slice(-4))
  const nome = texto.slice(0, texto.indexOf(' de '))
  const mes = Array.from({ length: 12 }, (_, i) => nomeDoMes(ano, i + 1).slice(0, -8)).indexOf(nome) + 1
  return ano * 12 + mes
}

export async function escolherPeriodo(campo: RegExp | string, inicio: string, fim = inicio) {
  fireEvent.click(screen.getByLabelText(campo))
  const calendario = within(await screen.findByRole('dialog', { name: /Calendário/ }))
  for (const iso of fim === inicio ? [inicio] : [inicio, fim]) {
    const [ano, mes] = iso.split('-').map(Number)
    const alvo = ano * 12 + mes
    for (let i = 0; i < 48 && mesVisto(calendario) !== alvo; i += 1) {
      const paraTras = mesVisto(calendario) > alvo
      fireEvent.click(calendario.getByRole('button', { name: paraTras ? 'Mês anterior' : 'Próximo mês' }))
    }
    fireEvent.click(calendario.getByRole('button', { name: nomeDoDia(iso) }))
  }
  fireEvent.keyDown(document, { key: 'Escape' })
}
