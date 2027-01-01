// Writes src/reference.js: where the joints of the reference body are at rest. Angles of 0 mean this stance, for every human model.
import fs from 'node:fs';
import { Model } from '../src/model.js';
fs.writeFileSync('src/reference.js', 'export default {};\n');
const m = Model.read(fs.readFileSync('models/man.glb'));
const rows = m.ids.map(id => `  ${id}: [${m.head[id].map(x => +x.toFixed(5)).join(', ')}],`);
fs.writeFileSync('src/reference.js', `// Made by scripts/reference.js from models/man.glb: joint positions at rest in metres (left, up, forward).\nexport default {\n${rows.join('\n')}\n};\n`);
