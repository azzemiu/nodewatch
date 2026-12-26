import { Reflector } from '@nestjs/core';

/** Allows requests without an access token. All other endpoints require one. */
export const Public = Reflector.createDecorator<void, true>({ transform: () => true });
