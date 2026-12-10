import * as nodeModule from 'node:module';
import { resolve, load } from './ts-loader.mjs';

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({ resolve, load });
} else {
  nodeModule.register('./ts-loader.mjs', import.meta.url);
}
