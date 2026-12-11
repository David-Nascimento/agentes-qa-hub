# Registro de agentes (Jano)

Cada arquivo `registro/<nome>.json` põe um agente de fora no fluxo do Zeus, sem mexer no núcleo.
Os arquivos de `exemplos/` não entram: copie um para cá para ligar.

```bash
cp registro/exemplos/ares.json registro/ares.json
npm run jano                    # lista os agentes registrados
npm run jano -- plano PROJ-101  # quem entra no fluxo desta story e por quê
npm run jano -- testar Ares     # chama o agente sozinho
```

Formato, contrato de entrada e saída e exemplos em outras linguagens: [docs/guias/jano.md](../docs/guias/jano.md).
