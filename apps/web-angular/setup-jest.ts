import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';

setupZoneTestEnv();

// The test browser speaks Spanish: the interface starts in its source language
// and each spec switches to English on purpose (I18nService.set('en')).
Object.defineProperty(navigator, 'languages', { value: ['es-ES', 'es'], configurable: true });
Object.defineProperty(navigator, 'language', { value: 'es-ES', configurable: true });
