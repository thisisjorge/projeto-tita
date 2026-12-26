import metadata from '../package.json' with { type: 'json' };

export const APP_VERSION: string = metadata.version;
