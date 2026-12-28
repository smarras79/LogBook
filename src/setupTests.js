// Test setup: make sure TextDecoder/TextEncoder exist in the jsdom test environment.
import { TextDecoder, TextEncoder } from 'util';

if (typeof global.TextDecoder === 'undefined') global.TextDecoder = TextDecoder;
if (typeof global.TextEncoder === 'undefined') global.TextEncoder = TextEncoder;
