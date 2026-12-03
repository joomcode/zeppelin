/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { publishedSymbol } from '@zeppelin/core';
import { NotebookComponent } from '../notebook/notebook.component';

@Component({
  selector: 'zeppelin-linked-paragraph',
  templateUrl: './linked-paragraph.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LinkedParagraphComponent extends NotebookComponent {
  readonly [publishedSymbol] = true;

  get embedded(): boolean {
    return window.self !== window.top || this.activatedRoute.snapshot.queryParamMap.has('asIframe');
  }
}
