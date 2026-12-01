type Request = { method?: string }
type Response = { status: (code: number) => Response; json: (body: unknown) => void }

export default function handler(_req: Request, res: Response) {
  return res.status(410).json({
    error: 'A sincronização de treinos Hevy para o MacroTrack está desativada. Os termos atuais da Hevy proíbem importar dados de treino para outro aplicativo de acompanhamento.',
  })
}
