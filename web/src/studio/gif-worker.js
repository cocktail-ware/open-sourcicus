import { gif } from '../../../src/gif.js';
onmessage = e => { const bytes = gif(e.data.frames, { ...e.data.options, onFrame: p => postMessage({ progress: p }) }); postMessage({ bytes }, [bytes.buffer]); };
