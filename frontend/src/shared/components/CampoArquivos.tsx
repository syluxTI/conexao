import { useRef } from 'react'
import { Paperclip, X } from 'lucide-react'
import { Button } from './Button'

interface CampoArquivosProps {
  /** Vai no input nativo, para o `<label for>` do Field continuar apontando nele. */
  id: string
  accept?: string
  arquivos: File[]
  /** Recebe os arquivos da escolha — quem chama ACUMULA, ver o comentário. */
  onAdicionar: (novos: File[]) => void
  onRemover: (indice: number) => void
  /** Rótulo do botão quando ainda não há nada anexado. */
  rotulo?: string
  /** Rótulo quando já há — o botão passa a somar, não a trocar. */
  rotuloMais?: string
  vazio?: string
  disabled?: boolean
}

/**
 * Seletor de VÁRIOS arquivos, com a lista do que já foi anexado.
 *
 * Irmão do `CampoArquivo` (singular), e separado dele de propósito: o de um
 * arquivo tem contrato `File | null` e seis telas o usam assim. Juntar os dois
 * num componente com dois modos faria toda chamada existente carregar props que
 * não usa, e a UI é genuinamente outra — aqui há uma lista, e cada item precisa
 * de um jeito de sair.
 *
 * POR QUE ACUMULAR, e não substituir: o seletor nativo devolve só os arquivos
 * da ÚLTIMA escolha. Quem anexou dois e lembrou do terceiro escolhe de novo, e
 * substituir perderia os dois primeiros sem avisar — a forma mais calada de
 * perder comprovante. Então este componente só REPORTA a escolha; a lista mora
 * em quem chama, e é lá que ela cresce.
 *
 * O `<input>` nativo fica `hidden` pelo mesmo motivo do irmão: o controle cru
 * desenha "Procurar… Nenhum arquivo selecionado" e não se lê como clicável.
 * `hidden` é atributo, não `display:none`, para o campo continuar existindo para
 * o formulário e para o leitor de tela.
 */
export function CampoArquivos({
  id,
  accept,
  arquivos,
  onAdicionar,
  onRemover,
  rotulo = 'Escolher arquivos',
  rotuloMais = 'Anexar mais',
  vazio = 'Nenhum arquivo',
  disabled = false,
}: CampoArquivosProps) {
  const campo = useRef<HTMLInputElement>(null)

  /**
   * Limpar o `value` antes de abrir é o que permite reescolher o MESMO arquivo:
   * sem isso o navegador entende que nada mudou e não dispara `change`.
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
        multiple
        hidden
        disabled={disabled}
        onChange={(e) => {
          const escolhidos = [...(e.target.files ?? [])]
          if (escolhidos.length > 0) onAdicionar(escolhidos)
        }}
      />
      <div className="campo-arquivo">
        <Button
          type="button"
          variant="sec"
          onClick={abrir}
          disabled={disabled}
          aria-describedby={`${id}-nomes`}
        >
          <Paperclip size={16} /> {arquivos.length > 0 ? rotuloMais : rotulo}
        </Button>
        {/* O CONTADOR diz QUANTOS; a lista abaixo diz QUAIS. Separados porque
            são duas perguntas: "anexei tudo?" se responde de relance, "anexei o
            certo?" exige ler nome por nome. */}
        <span className="campo-arquivo-nome">
          {arquivos.length === 0
            ? vazio
            : `${arquivos.length} ${arquivos.length === 1 ? 'arquivo' : 'arquivos'}`}
        </span>
      </div>

      {arquivos.length > 0 && (
        <ul id={`${id}-nomes`} className="campo-arquivos-lista">
          {arquivos.map((a, i) => (
            // A CHAVE LEVA O ÍNDICE porque dois arquivos podem ter o mesmo nome
            // (duas fotos "IMG_0001.jpg" de celulares diferentes). Só o nome
            // faria o React reusar a linha errada ao remover uma delas.
            <li key={`${i}-${a.name}`}>
              <Paperclip size={13} aria-hidden="true" />
              <span className="campo-arquivos-nome" title={a.name}>
                {a.name}
              </span>
              <button
                type="button"
                className="campo-arquivos-del"
                aria-label={`Remover ${a.name}`}
                disabled={disabled}
                onClick={() => onRemover(i)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
