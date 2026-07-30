import { DesktopConnection } from '@/background/desktop-connection'

export default defineBackground(() => {
  const connection = new DesktopConnection()
  void connection.start()
})
