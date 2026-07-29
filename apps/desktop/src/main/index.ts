import { app } from 'electron'

import { createApplication, type Application } from './app/create'
import { initializeRuntimePaths } from './app/runtime-paths'

const runtimePaths = initializeRuntimePaths()
let application: Application | null = null

void app
  .whenReady()
  .then(async () => {
    application = await createApplication(runtimePaths)
    await application.start()
  })
  .catch((error) => {
    console.error('Could not start the application.', error)
    app.exit(1)
  })

app.on('before-quit', (event) => {
  if (!application) {
    return
  }
  event.preventDefault()
  void application.shutdownAndExit().catch((error) => {
    console.error('Could not shut down the application cleanly.', error)
    app.exit(1)
  })
})
