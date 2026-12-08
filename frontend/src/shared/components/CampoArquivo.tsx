import { useRef } from 'react'
import { Paperclip } from 'lucide-react'
import { Button } from './Button'

interface CampoArquivoProps {
  /** Vai no input nativo, para o <label for> do Field continuar apontando nele. */
  id: string
  accept?: string
  arquivo: File | null
  onEscolher: (arquivo: File | null) => void
  /** Rótulo do botão quando ainda não há arquivo. */
  rotulo?: string
  /** O que dizer no lugar do nome enquanto está vazio. */
  vazio?: string
  disabled?: boolean
}

/**
 * Seletor de arquivo com cara de botão.
 *
 * O `<input type="file">` cru desenha "Procurar… Nenhum arquivo selecionado" —
 * texto cinza, sem borda, sem cursor de mão. Não se lê como algo clicável, e
 * num formulário de campos estilizados ele some. Não adianta estilizar: o
 * controle nativo não é estilizável de forma confiável entre navegadores.
 *
 * Então o nativo fica `hidden` e quem aparece é um botão de verdade, que
 * dispara o clique dele. O `hidden` é atributo, e não `display:none` no CSS,
 * para o campo continuar existindo para o formulário e para o leitor de tela.
 *
 * O padrão nasceu na foto de Minha conta; aqui ele vira componente porque a
 * mesma tela crua reapareceu no comprovante de reembolso.
 */
export function CampoArquivo({
  id,
  accept,
  arquivo,
  onEscolher,
  rotulo = 'Escolher arquivo',
  vazio = 'Nenhum arquivo',
  disabled = false,
}: CampoArquivoProps) {
  const campo = useRef<HTMLInputElement>(null)

  /**
   * Limpar o `value` antes de abrir é o que permite reescolher o MESMO arquivo:
   * sem isso o navegador entende que nada mudou e não dispara `change` — quem
   * anexou o arquivo errado, trocou e quis voltar ao certo ficava sem resposta.
   */
  function abrir() {
    if (campo.current == null) return
    campo.current.value = ''
    campo.current.click()
  }

  return (
    <>
      <input
        id={id}
        ref={campo}
        type="file"
        accept={accept}
        hidden
        disabled={disabled}
        onChange={(e) => onEscolher(e.target.files?.[0] ?? null)}
      />
      <div className="campo-arquivo">
        <Button
          type="button"
          variant="sec"
          onClick={abrir}
          disabled={disabled}
          aria-describedby={`${id}-nome`}
        >
          <Paperclip size={16} /> {arquivo != null ? 'Trocar arquivo' : rotulo}
        </Button>
        <span id={`${id}-nome`} className="campo-arquivo-nome" title={arquivo?.name}>
          {arquivo?.name ?? vazio}
        </span>
      </div>
    </>
  )
}
