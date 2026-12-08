# Módulos do backend

Cada módulo do portal ganha uma pasta aqui seguindo o padrão **rota → controller → service**:

```
src/modules/<modulo>/
├── <modulo>.routes.ts      # Router do Express: caminhos + middlewares (requireAuth, requireRole)
├── <modulo>.controller.ts  # Traduz HTTP ⇄ domínio: valida input, chama o service, monta a resposta
└── <modulo>.service.ts     # Regra de negócio + acesso a dados (Supabase). Sem nada de HTTP aqui.
```

Regras da casa:

1. **Toda rota de módulo passa por `requireAuth`** e, quando o recurso for restrito,
   por `requireRole('rh', 'cfo')` etc. Nunca confie em filtro feito só no frontend.
2. **O service decide o que o papel pode ver.** O client `supabaseAdmin` ignora RLS,
   então cada service é responsável por filtrar pelos dados do `req.user` recebido.
3. **Anonimato é arquitetural**: módulos anônimos (NR-1, denúncia) nunca gravam
   `user_id` junto da resposta — ver `docs/ARCHITECTURE.md`.
4. Registre o router do módulo em `src/routes/index.ts`.

Módulos previstos: `denuncia`, `compliance`, `documentos`, `feedback-pdi`,
`financeiro`, `folgas`, `nr1`, `plano-saude`, `testes`, `treinamentos`.
