import { Toaster as Sonner, type ToasterProps } from 'sonner'

function Toaster(props: ToasterProps): React.JSX.Element {
  return <Sonner theme="system" richColors {...props} />
}

export { Toaster }
