import type React from 'react'

export const BeforeLogin: React.FC = () => {
  return (
    <div>
      <p>
        <b>Bem-vindo ao painel da Fazenda Lermen!</b>
        {' Esta área é exclusiva para administradores gerenciarem a loja. Clientes devem '}
        <a href={`${process.env.PAYLOAD_PUBLIC_SERVER_URL}/login`}>acessar pelo login do site</a>
        {' para consultar sua conta, histórico de pedidos e endereços.'}
      </p>
    </div>
  )
}
