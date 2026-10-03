import { EXTENSION_VERSION } from '../../../src/shared/autofill'
import { chromeStore } from '../panel/chromeStore'
import { startBridge } from './bridge'

startBridge(window, chromeStore, EXTENSION_VERSION)
