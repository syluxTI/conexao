import { Moon, Sun } from 'lucide-react'
import { useTema } from '../hooks/useTema'

/**
 * A CHAVE DO TEMA — claro e escuro, na lateral, abaixo dos módulos.
 *
 * `role="switch"` com `aria-checked`, e não dois botões nem um `<select>`: são
 * dois estados de uma mesma coisa, e é essa a semântica que o leitor de tela
 * anuncia como "ativado/desativado" sem precisar de texto extra.
 *
 * O NOME ACESSÍVEL É FIXO ("Modo escuro") e só o `aria-checked` muda. Um nome
 * que alternasse entre "Modo escuro" e "Modo claro" faria o mesmo controle
 * trocar de identidade a cada clique: quem navega por voz pede "modo escuro",
 * acerta, e na segunda vez o comando não existe mais.
 *
 * O rótulo visível FICA NO DOM nos dois modos da lateral — no trilho de 72px
 * quem o apaga é o CSS, como nos links do menu. `display: none` aqui tiraria o
 * texto de quem lê a tela, e sobraria uma chave sem nome.
 *
 * NÃO é exportada pelo barril de `shared/components` (nem `useTema` pelo de
 * `shared/hooks`), de propósito: a lateral é a única consumidora, e o barril é
 * importado por quase toda página — entrar nele põe o store do tema no grafo
 * de import de todo teste de componente do portal, em troca de nada.
 */
export function ChaveDeTema() {
  const { escuro, alternar } = useTema()
  return (
    <div className="chave-tema-caixa">
      <button
        type="button"
        className="chave-tema"
        role="switch"
        aria-checked={escuro}
        aria-label="Modo escuro"
        title={escuro ? 'Voltar ao modo claro' : 'Mudar para o modo escuro'}
        onClick={alternar}
      >
        {/* O trilho é decoração: quem diz o estado é o `aria-checked` do botão,
            e os dois ícones juntos seriam anunciados como "sol lua" no meio do
            nome do controle. */}
        <span className="chave-trilho" aria-hidden="true">
          <Sun className="chave-ico chave-sol" size={13} />
          <Moon className="chave-ico chave-lua" size={13} />
          <span className="chave-bolha" />
        </span>
        <span className="chave-txt">{escuro ? 'Modo escuro' : 'Modo claro'}</span>
      </button>
    </div>
  )
}
