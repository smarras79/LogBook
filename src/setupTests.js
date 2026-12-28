// Jest setup: jsdom (as shipped with react-scripts 5) lacks TextDecoder/TextEncoder.
import { TextDecoder, TextEncoder } from 'util';

if (typeof global.TextDecoder === 'undefined') global.TextDecoder = TextDecoder;
if (typeof global.TextEncoder === 'undefined') global.TextEncoder = TextEncoder;
