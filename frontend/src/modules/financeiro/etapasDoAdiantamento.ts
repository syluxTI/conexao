/**
 * MUDOU DE ENDEREÇO (04/11/2026): a máquina de etapas mora em
 * `shared/lib/etapasDoAdiantamento.ts`, porque a aba Premiações (módulo
 * `destaques`) passou a falar o mesmo fluxo — e módulo irmão não importa de
 * módulo irmão. Este arquivo só reexporta, para quem já importava daqui.
 */
export * from '../../shared/lib/etapasDoAdiantamento'
