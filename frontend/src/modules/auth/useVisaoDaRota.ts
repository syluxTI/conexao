import { useMemo } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { findModuleByPath } from '../../shared/lib/modules'
import { resolverVisao } from '../../shared/lib/visaoDaRota'
import type { VisaoDaRota } from '../../shared/lib/visaoDaRota'
import type { ModuleDef } from '../../shared/lib/modules'
import { useAuth } from './useAuth'

/** O nome do parâmetro, num lugar só — a sidebar escreve, este hook lê. */
export const PARAM_ACESSO = 'acesso'

/**
 * O nome ANTIGO do mesmo parâmetro, aceito calado.
 *
 * O portal chamava isto de "chapéu" e a sidebar escrevia `?chapeu=financeiro`.
 * Quem do Financeiro salvou o atalho nos favoritos, ou deixou a aba aberta,
 * tem esse link — e sem esta linha ele pararia de abrir a folha da empresa e
 * cairia no contracheque da própria pessoa, sem erro e sem explicação.
 *
 * PODE SAIR a partir de dezembro de 2026: até lá todo favorito terá sido
 * refeito pela navegação normal, porque a sidebar só escreve o nome novo.
 */
const PARAM_LEGADO = 'chapeu'

export interface VisaoDaRotaComModulo extends VisaoDaRota {
  /** O módulo da rota atual, ou null (Início, Minha conta, 404). */
  modulo: ModuleDef | null
}

/**
 * Qual visão desenha a tela ATUAL, a partir da rota.
 *
 * Lê `realRole`, `viewAsRole` e `funcao` — os VERDADEIROS — e nunca o `role`
 * já resolvido. Ler o `role` faria o hook consumir a própria saída quando
 * chamado por dentro do `AcessoProvider`, e a visão se realimentaria a cada
 * navegação.
 *
 * A conta é síncrona, no render. Fosse um `useEffect`, a primeira pintura de
 * `/cadastro` para quem só o alcança pelo acesso mostraria "Acesso restrito"
 * por um quadro antes de se corrigir — um susto por navegação.
 */
export function useVisaoDaRota(): VisaoDaRotaComModulo {
  const { realRole, funcao, viewAsRole } = useAuth()
  const { pathname } = useLocation()
  const [params] = useSearchParams()

  // O nome novo primeiro: se um link trouxer os dois, quem vale é o atual.
  const acessoPedido = params.get(PARAM_ACESSO) ?? params.get(PARAM_LEGADO)

  return useMemo(() => {
    const modulo = findModuleByPath(pathname) ?? null
    return { ...resolverVisao({ modulo, acessoPedido, viewAsRole, papelReal: realRole, funcao }), modulo }
  }, [pathname, acessoPedido, viewAsRole, realRole, funcao])
}
