import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Lang, parseLang } from './i18n';

/** Język odpowiedzi z nagłówka Accept-Language: `list(@ReqLang() lang: Lang)`. Domyślnie polski. */
export const ReqLang = createParamDecorator((_data: unknown, ctx: ExecutionContext): Lang => {
  return parseLang(ctx.switchToHttp().getRequest().headers['accept-language']);
});
