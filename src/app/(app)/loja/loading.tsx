import { Grid } from '@/components/Grid'

const SKELETON_KEYS = [
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  's7',
  's8',
  's9',
  's10',
  's11',
  's12',
]

export default function Loading() {
  return (
    <Grid className="grid-cols-2 lg:grid-cols-3">
      {SKELETON_KEYS.map((key) => {
        return <div className="animate-pulse bg-neutral-100 dark:bg-neutral-900" key={key} />
      })}
    </Grid>
  )
}
