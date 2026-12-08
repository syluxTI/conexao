import { useCallback, useEffect, useRef, useState } from 'react'
import { ZoomIn } from 'lucide-react'
import { Button, Modal } from '../../../shared/components'
import { areaFonte, escalaMinima, limitarDeslocamento, type Deslocamento } from '../recorte'

/**
 * Recorte da foto de perfil: arrastar para enquadrar, deslizar para o zoom.
 *
 * Sem biblioteca. O que a tela faz é desenhar a imagem num `<canvas>` com uma
 * escala e um deslocamento; quem decide os limites é `recorte.ts`, que é testado.
 * Trazer uma dependência para isso custaria mais em bundle e em CVE do que as
 * três funções que a substituem.
 */

/** Lado do quadrado de recorte na tela, em CSS px. */
const LADO = 280

/**
 * Lado da imagem gravada. 512 é o dobro do maior lugar onde a foto aparece
 * hoje (o círculo de 104px, em telas 2×), então dá folga sem guardar um retrato
 * de 4000px que ninguém vai ver inteiro.
 */
const SAIDA = 512

/** Passos do zoom acima do mínimo — 3× cobre recorte de rosto com sobra. */
const ZOOM_MAX = 3

interface RecorteFotoProps {
  /** O arquivo escolhido. `null` fecha o modal. */
  arquivo: File | null
  onCancelar: () => void
  /** Recebe a imagem já recortada, pronta para subir. */
  onConfirmar: (recortada: File) => void
}

export function RecorteFoto({ arquivo, onCancelar, onConfirmar }: RecorteFotoProps) {
  const [imagem, setImagem] = useState<ImageBitmap | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [escala, setEscala] = useState(1)
  const [minimo, setMinimo] = useState(1)
  const [deslocamento, setDeslocamento] = useState<Deslocamento>({ x: 0, y: 0 })
  const arrasto = useRef<{ x: number; y: number; d: Deslocamento } | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  /* Carrega o arquivo. `imageOrientation: 'from-image'` respeita o EXIF — sem
     isso a foto de celular entra deitada e a pessoa recorta a orelha. */
  useEffect(() => {
    if (arquivo == null) return
    let ativo = true
    let bitmap: ImageBitmap | null = null

    createImageBitmap(arquivo, { imageOrientation: 'from-image' })
      .then((bmp) => {
        if (!ativo) {
          bmp.close()
          return
        }
        bitmap = bmp
        const min = escalaMinima(bmp.width, bmp.height, LADO)
        setImagem(bmp)
        setMinimo(min)
        setEscala(min)
        // Começa centralizado: é o enquadramento que a pessoa esperaria ver.
        setDeslocamento({
          x: (LADO - bmp.width * min) / 2,
          y: (LADO - bmp.height * min) / 2,
        })
        setErro(null)
      })
      .catch(() => {
        if (ativo) setErro('Não foi possível abrir esta imagem. Tente outro arquivo.')
      })

    return () => {
      ativo = false
      bitmap?.close()
      // Sai do estado junto: guardar um bitmap já fechado é convite para um
      // `drawImage` futuro estourar num lugar que não tem nada a ver.
      setImagem(null)
    }
  }, [arquivo])

  /* Desenha a cada mudança de escala/deslocamento. */
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx == null || imagem == null) return
    ctx.clearRect(0, 0, LADO, LADO)
    ctx.drawImage(
      imagem,
      deslocamento.x,
      deslocamento.y,
      imagem.width * escala,
      imagem.height * escala,
    )
  }, [imagem, escala, deslocamento])

  const mover = useCallback(
    (proximo: Deslocamento) => {
      if (imagem == null) return
      setDeslocamento(limitarDeslocamento(proximo, imagem.width, imagem.height, escala, LADO))
    },
    [imagem, escala],
  )

  function aoPressionar(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    arrasto.current = { x: e.clientX, y: e.clientY, d: deslocamento }
  }

  function aoArrastar(e: React.PointerEvent<HTMLCanvasElement>) {
    const inicio = arrasto.current
    if (inicio == null) return
    mover({ x: inicio.d.x + (e.clientX - inicio.x), y: inicio.d.y + (e.clientY - inicio.y) })
  }

  function aoSoltar() {
    arrasto.current = null
  }

  /**
   * Zoom preso ao CENTRO do quadrado — sem isso a imagem escorrega para o canto
   * a cada passo e a pessoa precisa reenquadrar depois de cada ajuste.
   */
  function aoMudarZoom(nova: number) {
    if (imagem == null) return
    const meio = LADO / 2
    const fator = nova / escala
    setEscala(nova)
    setDeslocamento(
      limitarDeslocamento(
        {
          x: meio - (meio - deslocamento.x) * fator,
          y: meio - (meio - deslocamento.y) * fator,
        },
        imagem.width,
        imagem.height,
        nova,
        LADO,
      ),
    )
  }

  function confirmar() {
    if (imagem == null || arquivo == null) return
    const area = areaFonte(deslocamento, escala, LADO)

    const saida = document.createElement('canvas')
    saida.width = SAIDA
    saida.height = SAIDA
    const ctx = saida.getContext('2d')
    if (ctx == null) return setErro('Não foi possível preparar a imagem neste navegador.')

    // Fundo branco antes de desenhar: a saída é JPEG, que não tem transparência,
    // e um PNG transparente viraria retrato com fundo preto.
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, SAIDA, SAIDA)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(imagem, area.sx, area.sy, area.tamanho, area.tamanho, 0, 0, SAIDA, SAIDA)

    saida.toBlob(
      (blob) => {
        if (blob == null) return setErro('Não foi possível gerar a imagem recortada.')
        // A extensão acompanha o conteúdo: o backend grava `originalname` em
        // `foto_nome`, e um ".png" com bytes de JPEG confundiria quem baixasse.
        const nome = `${arquivo.name.replace(/\.[^.]+$/, '')}.jpg`
        onConfirmar(new File([blob], nome, { type: 'image/jpeg' }))
      },
      'image/jpeg',
      0.9,
    )
  }

  return (
    <Modal
      open={arquivo != null}
      title="Ajustar a foto"
      subtitle="Arraste para enquadrar e use o controle para aproximar."
      onClose={onCancelar}
    >
      {erro != null && (
        <p className="login-err" role="alert">
          {erro}
        </p>
      )}

      <div className="rec-palco">
        <canvas
          ref={canvas}
          width={LADO}
          height={LADO}
          className="rec-canvas"
          onPointerDown={aoPressionar}
          onPointerMove={aoArrastar}
          onPointerUp={aoSoltar}
          onPointerCancel={aoSoltar}
        />
        {/* Só a máscara do círculo; os cliques passam direto para o canvas. */}
        <div className="rec-mascara" aria-hidden="true" />
      </div>

      <div className="rec-zoom">
        <ZoomIn size={16} aria-hidden="true" />
        <input
          type="range"
          aria-label="Aproximar a imagem"
          min={minimo}
          max={minimo * ZOOM_MAX}
          step={minimo / 100}
          value={escala}
          disabled={imagem == null}
          onChange={(e) => aoMudarZoom(Number(e.target.value))}
        />
      </div>

      <div className="rec-acoes">
        <Button variant="sec" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={imagem == null} onClick={confirmar}>
          Usar esta foto
        </Button>
      </div>
    </Modal>
  )
}
