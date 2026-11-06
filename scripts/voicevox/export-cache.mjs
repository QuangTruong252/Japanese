import { createHash } from 'node:crypto';

/** Tham số mã hóa mp3; đổi chúng thì mọi file phải xuất lại nên nằm trong dấu vân tay. */
export const ENCODE_ARGS = ['-ac', '1', '-ar', '24000', '-b:a', '32k'];

/** Dấu vân tay của một lần xuất: nội dung WAV + tham số mã hóa. */
export const fingerprint = (wav) => createHash('sha1').update(wav).update(ENCODE_ARGS.join(' ')).digest('hex');

/** Chỉ bỏ qua khi mp3 còn đó và lần xuất trước dùng đúng nội dung WAV này. */
export const upToDate = (state, key, wav, mp3Exists) => mp3Exists && state[key] === fingerprint(wav);
