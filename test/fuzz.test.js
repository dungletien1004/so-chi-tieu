// Server đối chiếu với mô hình độc lập trong fuzz-model.js.
// Chạy nhiều hơn: FUZZ_SEEDS=200 FUZZ_STEPS=300 node --test test/fuzz.test.js
import { fuzz } from './fuzz-model.js';
import { startApi } from './helpers.js';

fuzz(startApi);
