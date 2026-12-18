import { iniciarServidor } from '../playwright-servidor.mjs';
import { server } from './preview.mjs';

export default async function setup() {
    return iniciarServidor(server, 8766);
}
