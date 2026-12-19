export const ORDER_STATUS_VALUES = [
  'pending',
  'processing',
  'awaiting_payment',
  'partial_payment',
  'reserved',
  'documentation',
  'awaiting_pickup',
  'in_transit',
  'completed',
  'cancelled',
  'refunded',
] as const

export type OrderStatusValue = (typeof ORDER_STATUS_VALUES)[number]

export const ORDER_STATUS_LABELS: Record<OrderStatusValue, string> = {
  pending: 'Pendente de aprovação',
  processing: 'Aprovado',
  awaiting_payment: 'Aguardando pagamento',
  partial_payment: 'Pagamento parcial',
  reserved: 'Reservado',
  documentation: 'Documentação em preparação',
  awaiting_pickup: 'Aguardando retirada',
  in_transit: 'Em transporte',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
}

export const ORDER_STATUS_OPTIONS: Array<{ label: string; value: OrderStatusValue }> =
  ORDER_STATUS_VALUES.map((value) => ({
    label: ORDER_STATUS_LABELS[value],
    value,
  }))
