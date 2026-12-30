import { createHash } from 'node:crypto';

export const ENCODE_ARGS = ['-ac', '1', '-ar', '24000', '-b:a', '32k'];

export const fingerprint = (wav) => createHash('sha1').update(wav).update(ENCODE_ARGS.join(' ')).digest('hex');

export const upToDate = (state, key, wav, mp3Exists) => mp3Exists && state[key] === fingerprint(wav);
