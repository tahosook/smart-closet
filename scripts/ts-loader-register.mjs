import * as nodeModule from 'node:module';
import { resolve } from './ts-loader.mjs';

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({ resolve });
} else {
  nodeModule.register('./ts-loader.mjs', import.meta.url);
}
