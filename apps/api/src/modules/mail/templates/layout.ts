import { LOGO, LOGO_SIZE } from '../branding.js';
import { html } from './html.js';

export interface EmailContent {
  /** Identifies the kind of message in the logs. */
  template: string;
  subject: string;
  /** Shown by email clients next to the subject. */
  preview: string;
  heading: string;
  /** Left out when the recipient may have no account. */
  firstName?: string;
  paragraphs: string[];
  action: { label: string; url: string };
  securityNotice: string;
}

export interface RenderedEmail {
  template: string;
  subject: string;
  html: string;
  text: string;
}

const FOOTER = 'Nodewatch. Infrastructure monitoring, incident response and team tasks.';
const AUTOMATED = 'This is an automated message. Replies are not read.';

const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
// The light theme of the web application.
const INK = '#09090b';
const MUTED = '#52525b';
const BLUE = '#2563eb';
const BORDER = '#e4e4e7';

/**
 * Anyone can register someone else's address with any name. Only plain names are used, so
 * that nobody can send links or advertising through these messages.
 */
function greeting(firstName = ''): string {
  const isPlainName = /^\p{L}[\p{L}\p{M}'’ -]{0,49}$/u.test(firstName);
  return isPlainName ? `Hello ${firstName},` : 'Hello,';
}

function renderText({ firstName, paragraphs, action, securityNotice }: EmailContent): string {
  return [
    greeting(firstName),
    ...paragraphs,
    `${action.label}:\n${action.url}`,
    securityNotice,
    `--\n${FOOTER}\n${AUTOMATED}`,
  ].join('\n\n');
}

/** Tables and inline styles, because many email clients support nothing else reliably. */
function renderHtml(content: EmailContent): string {
  const { subject, preview, heading, firstName, paragraphs, action, securityNotice } = content;
  // Long names and addresses must not make the message wider than a phone.
  const paragraph = (text: string) =>
    html`<p
      style="margin:0 0 16px;font-size:16px;line-height:24px;word-break:break-word;color:${INK}"
    >
      ${text}
    </p>`;

  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <title>${subject}</title>
        <style>
          @media (max-width: 480px) {
            .card {
              padding: 24px 20px !important;
            }
            .button {
              display: block !important;
            }
          }
        </style>
      </head>
      <body style="margin:0;padding:0;background:#ffffff;${FONT}">
        <div style="display:none;max-height:0;overflow:hidden">${preview}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="center" style="padding:32px 12px">
              <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                border="0"
                style="max-width:600px;text-align:left"
              >
                <tr>
                  <td style="padding:0 0 20px">
                    <!-- The text styles are for the alternative text, when images are off. -->
                    <img
                      src="cid:${LOGO.cid}"
                      alt="Nodewatch"
                      width="${String(LOGO_SIZE.width)}"
                      height="${String(LOGO_SIZE.height)}"
                      style="display:block;border:0;font-size:20px;line-height:23px;font-weight:700;color:${INK};${FONT}"
                    />
                  </td>
                </tr>
                <tr>
                  <td
                    class="card"
                    style="padding:36px 40px;background:#ffffff;border:1px solid ${BORDER};border-top:4px solid ${BLUE};border-radius:8px;${FONT}"
                  >
                    <h1 style="margin:0 0 20px;font-size:24px;line-height:32px;color:${INK}">
                      ${heading}
                    </h1>
                    ${[greeting(firstName), ...paragraphs].map(paragraph)}
                    <table
                      role="presentation"
                      width="100%"
                      cellpadding="0"
                      cellspacing="0"
                      border="0"
                    >
                      <tr>
                        <td style="padding:12px 0 28px">
                          <a
                            class="button"
                            href="${action.url}"
                            style="display:inline-block;padding:14px 28px;background:${BLUE};border-radius:6px;font-size:16px;font-weight:600;line-height:20px;text-align:center;text-decoration:none;color:#ffffff"
                            >${action.label}</a
                          >
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0 0 6px;font-size:14px;line-height:20px;color:${MUTED}">
                      If the button does not work, copy this link into your browser:
                    </p>
                    <p style="margin:0 0 24px;font-size:14px;line-height:20px;word-break:break-all">
                      <a href="${action.url}" style="color:${BLUE}">${action.url}</a>
                    </p>
                    <p
                      style="margin:0;padding:20px 0 0;border-top:1px solid ${BORDER};font-size:14px;line-height:20px;color:${MUTED}"
                    >
                      ${securityNotice}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td
                    style="padding:20px 4px 0;font-size:12px;line-height:18px;color:${MUTED};${FONT}"
                  >
                    ${FOOTER}<br />${AUTOMATED}
                  </td>
                </tr>
              </table>
              <!--[if mso]></td></tr></table><![endif]-->
            </td>
          </tr>
        </table>
      </body>
    </html>`.markup;
}

/** Renders the HTML and the plain-text version from the same content. */
export function renderEmail(content: EmailContent): RenderedEmail {
  const { template, subject } = content;
  return { template, subject, html: renderHtml(content), text: renderText(content) };
}

/** 86400 becomes "24 hours" and 1800 becomes "30 minutes". */
export function formatDuration(seconds: number): string {
  const [amount, unit] =
    seconds % 3600 === 0 ? [seconds / 3600, 'hour'] : [Math.floor(seconds / 60), 'minute'];
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`;
}
