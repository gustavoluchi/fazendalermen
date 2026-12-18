import type { FormFieldBlock } from '@payloadcms/plugin-form-builder/types'

export const buildInitialFormState = (fields: FormFieldBlock[]) => {
  const initialSchema: Record<string, string | boolean | undefined> = {}

  for (const field of fields ?? []) {
    if (field.blockType === 'checkbox') {
      initialSchema[field.name] = field.defaultValue
    } else if (
      field.blockType === 'country' ||
      field.blockType === 'email' ||
      field.blockType === 'text' ||
      field.blockType === 'select' ||
      field.blockType === 'state'
    ) {
      initialSchema[field.name] = ''
    }
  }

  return initialSchema
}
