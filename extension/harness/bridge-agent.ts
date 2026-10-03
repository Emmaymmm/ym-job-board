// Injected into the Career Workspace (in an iframe of bridge.html): the real
// bridge code, with the harness store in place of chrome.storage.
import { EXTENSION_VERSION } from '../../src/shared/autofill'
import { startBridge } from '../src/bridge/bridge'
import { harnessStore } from './store'

startBridge(window, harnessStore, EXTENSION_VERSION)
