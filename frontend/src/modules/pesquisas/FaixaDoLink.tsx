import { Link2 } from 'lucide-react'
import { SmallButton } from '../../shared/components'

export function FaixaDoLink({
  link,
  encerrada,
  aoCopiar,
  avisoColetivo = false,
}: {
  link: string
  encerrada: boolean
  aoCopiar: () => void
  avisoColetivo?: boolean
}) {
  return (
    <div className="pq-link">
      <span className="pq-link-rotulo">
        <Link2 size={13} aria-hidden="true" /> Link de preenchimento
      </span>
      <input
        className="sf-input"
        readOnly
        value={link}
        aria-label="Link de preenchimento"
        onFocus={(e) => e.currentTarget.select()}
      />
      <SmallButton tone="neutral" onClick={aoCopiar}>
        Copiar link
      </SmallButton>
      {encerrada && (
        <p className="pq-link-aviso">
          A pesquisa está encerrada — quem abrir este link não consegue responder.
        </p>
      )}
      {avisoColetivo && (
        <p className="pq-link-aviso">
          Link coletivo: qualquer colaborador logado abre e responde. O acesso individual de quem
          foi desligado, com login e senha de uso único, continua no botão “Link de saída”.
        </p>
      )}
    </div>
  )
}
