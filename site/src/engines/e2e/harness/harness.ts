import * as atlas from '../../index';

// The e2e runner drives the engines through this global.
(window as unknown as { atlas: typeof atlas }).atlas = atlas;
document.body.dataset.ready = '1';
