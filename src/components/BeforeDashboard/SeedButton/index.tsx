'use client'

import type React from 'react'
import { Fragment, useCallback, useState, type MouseEvent } from 'react'
import { toast } from '@payloadcms/ui'

import './index.scss'

const SuccessMessage: React.FC = () => (
  <div>
    Banco de dados populado! Você já pode{' '}
    <a target="_blank" rel="noopener noreferrer" href="/">
      visitar o site
    </a>
  </div>
)

export const SeedButton: React.FC = () => {
  const [loading, setLoading] = useState(false)
  const [seeded, setSeeded] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const handleClick = useCallback(
    async (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault()

      if (seeded) {
        toast.info('O banco de dados já foi populado.')
        return
      }
      if (loading) {
        toast.info('Carregamento dos dados já está em andamento.')
        return
      }
      if (error) {
        toast.error('Ocorreu um erro. Recarregue a página e tente novamente.')
        return
      }

      setLoading(true)

      try {
        toast.promise(
          new Promise((resolve, reject) => {
            try {
              fetch('/next/seed', { method: 'POST', credentials: 'include' })
                .then((res) => {
                  if (res.ok) {
                    resolve(true)
                    setSeeded(true)
                  } else {
                    reject(new Error('Ocorreu um erro ao popular o banco de dados.'))
                  }
                })
                .catch((error) => {
                  reject(error)
                })
            } catch (error) {
              reject(error)
            }
          }),
          {
            loading: 'Carregando dados iniciais...',
            success: <SuccessMessage />,
            error: 'Ocorreu um erro ao popular o banco de dados.',
          },
        )
      } catch (err) {
        setError(err)
      }
    },
    [loading, seeded, error],
  )

  let message = ''
  if (loading) message = ' (carregando...)'
  if (seeded) message = ' (concluído!)'
  if (error) message = ` (erro: ${error})`

  return (
    <Fragment>
      <button type="button" className="seedButton" onClick={handleClick}>
        Carregar dados iniciais
      </button>
      {message}
    </Fragment>
  )
}
