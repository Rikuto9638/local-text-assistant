import { DesktopConnection } from '../src/background/desktop-connection'

export default defineBackground(() => {
  const connection = new DesktopConnection()
  void connection.start()
})
