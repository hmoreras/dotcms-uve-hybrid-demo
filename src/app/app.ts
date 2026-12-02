import { HttpClient } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** A menu entry from /data/nav (dotCMS Navigation API). Folders carry their pages as children. */
export interface NavLink {
  title: string;
  href: string;
  children?: NavLink[];
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);
  role = signal<{ role: 'public' | 'preview' } | null>(null);
  nav = signal<NavLink[]>([]);

  ngOnInit() {
    this.http.get<{ role: 'public' | 'preview' }>('/data/role').subscribe({
      next: (r) => this.role.set(r),
      error: () => this.role.set(null),
    });
    // The menu is optional: if dotCMS can't answer, the page still renders without it.
    this.http.get<NavLink[]>('/data/nav').subscribe({
      next: (items) => this.nav.set(items ?? []),
      error: () => this.nav.set([]),
    });
  }
}
