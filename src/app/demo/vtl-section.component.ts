import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

import { DotCMSShowWhenDirective } from '@dotcms/angular';
import { UVE_MODE } from '@dotcms/types';

import { DOTCMS_URL } from './dotcms-url';
import { RendererBadgeComponent } from './renderer-badge.component';

/**
 * Shows a section that is still rendered by dotCMS with VTL (the usual
 * "VTL component viewer" in hybrid apps). The HTML comes inside the Page API response
 * (widgetCodeJSON, filled by $dotJSON in the widget code), so:
 *  - no second request to the render endpoint, and
 *  - inside the editor, UVE delivers the draft version of this section too.
 * The HTML is trusted because it comes from the CMS, not from users.
 */
@Component({
  selector: 'demo-vtl-section',
  imports: [DotCMSShowWhenDirective, RendererBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="vtl" />
      @if (html()) {
        <div class="prose prose-slate max-w-none" [innerHTML]="html()"></div>
      } @else if (imageUrl(); as src) {
        <!-- An image dropped from the palette (dotAsset / image content): no code needed either. -->
        <img class="w-full rounded-lg" [src]="src" [alt]="contentlet().title || ''" />
      } @else {
        <div *dotCMSShowWhen="UVE_MODE.EDIT" class="rounded border border-dashed p-4 text-sm text-slate-500">
          {{ contentlet().contentType }}: no Angular component and no HTML yet (a VTL widget adds one line: $dotJSON.put("html", ...)).
        </div>
      }
    </div>
  `,
})
export class VtlSectionComponent {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dotcmsUrl = inject(DOTCMS_URL);
  contentlet = input.required<{
    contentType: string;
    title?: string;
    identifier?: string;
    baseType?: string;
    widgetCodeJSON?: { html?: string };
    asset?: unknown;
    image?: unknown;
  }>();
  UVE_MODE = UVE_MODE;
  imageUrl = computed(() => {
    const c = this.contentlet();
    if (c.baseType === 'DOTASSET' && c.identifier) return `${this.dotcmsUrl}/dA/${c.identifier}/asset/1200w`;
    const img = c.image as string | { identifier?: string } | undefined;
    const id = typeof img === 'string' ? img : img?.identifier;
    return id ? `${this.dotcmsUrl}/dA/${id}/image/1200w` : null;
  });
  html = computed(() => {
    const raw = this.contentlet().widgetCodeJSON?.html;
    if (!raw) return null;
    // Asset links in VTL are relative to dotCMS (/dA/...); point them at dotCMS.
    const fixed = raw.replace(/(src|href)="\/(dA|contentAsset)\//g, `$1="${this.dotcmsUrl}/$2/`);
    return this.sanitizer.bypassSecurityTrustHtml(fixed);
  });
}
