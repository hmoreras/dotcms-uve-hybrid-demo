import { HttpClient } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);
  role = signal<{ role: 'public' | 'preview' } | null>(null);

  ngOnInit() {
    this.http.get<{ role: 'public' | 'preview' }>('/data/role').subscribe({
      next: (r) => this.role.set(r),
      error: () => this.role.set(null),
    });
  }
}
