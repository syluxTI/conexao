import { Hammer } from 'lucide-react'
import type { ModuleDef } from '../lib/modules'
import { PageHead } from './PageHead'
import { Block, Tag } from './Block'

/** Página placeholder padrão de módulo: nome + descrição + aviso de construção. */
export function ModulePlaceholder({ module }: { module: ModuleDef }) {
  return (
    <div className="wrap">
      <PageHead title={module.label} subtitle={module.description} />
      <Block
        number={<Hammer size={15} />}
        title="Módulo em construção"
        subtitle="Este módulo faz parte da fundação do portal e será implementado em breve."
        headerRight={<Tag>Em breve</Tag>}
      >
        <p style={{ color: 'var(--biz)', fontSize: 13.5 }}>
          A rota, o controle de acesso por papel e o layout já estão prontos — falta apenas o
          conteúdo do módulo <b>{module.label}</b>.
        </p>
      </Block>
    </div>
  )
}
