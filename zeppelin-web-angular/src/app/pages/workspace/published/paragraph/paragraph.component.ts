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
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  QueryList,
  TemplateRef,
  ViewChild,
  ViewChildren
} from '@angular/core';
import { ParagraphBase } from '@zeppelin/core';
import {
  ParagraphConfigResult,
  ParagraphItem,
  ParagraphIResultsMsgItem
} from '@zeppelin/sdk';
import { HeliumService, MessageService, NgZService, NoteStatusService } from '@zeppelin/services';
import { SpellResult } from '@zeppelin/spell';
import { NzModalService } from 'ng-zorro-antd/modal';
import { NotebookParagraphResultComponent } from '../../share/result/result.component';

@Component({
  selector: 'zeppelin-publish-paragraph',
  templateUrl: './paragraph.component.html',
  styleUrls: ['./paragraph.component.less'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PublishedParagraphComponent extends ParagraphBase implements OnChanges {
  @Input() source!: ParagraphItem;
  @Input() canRun = false;
  @Input() embedded = true;
  previewCode = '';

  @ViewChild('codePreviewModal', { static: true }) codePreviewModal!: TemplateRef<void>;
  @ViewChildren(NotebookParagraphResultComponent)
  notebookParagraphResultComponents!: QueryList<NotebookParagraphResultComponent>;

  constructor(
    public messageService: MessageService,
    private heliumService: HeliumService,
    private nzModalService: NzModalService,
    noteStatusService: NoteStatusService,
    ngZService: NgZService,
    cdr: ChangeDetectorRef
  ) {
    super(messageService, noteStatusService, ngZService, cdr);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes.source) {
      this.paragraph = this.source;
      const empty = !this.source.results;
      this.setResults(this.source);
      this.originalText = this.source.text;
      this.initializeDefault(this.source.config, this.source.settings);
      if (changes.source.firstChange && this.embedded && this.canRun && empty) {
        this.showRunConfirmationModal();
      }
    }
  }

  setResults(paragraph: ParagraphItem) {
    if (paragraph.results) {
      this.results = paragraph.results.msg || [];
      this.configs = paragraph.config.results || {};
    }
    if (!paragraph.config) {
      paragraph.config = {};
    }
  }

  changeColWidth(_needCommit: boolean, _updateResult?: boolean): void {
    // noop
  }

  runParagraph(): void {
    if (!this.paragraph) {
      throw new Error('paragraph is not defined');
    }
    const text = this.paragraph.text;
    if (this.canRun && text && !this.isParagraphRunning) {
      const magic = SpellResult.extractMagic(this.paragraph.text);
      if (magic && this.heliumService.getSpellByMagic(magic)) {
        this.runParagraphUsingSpell(text, magic, false);
      } else {
        this.runParagraphUsingBackendInterpreter(text);
      }
    }
  }

  updateParagraphResult(resultIndex: number, config: ParagraphConfigResult, result: ParagraphIResultsMsgItem): void {
    const resultComponent = this.notebookParagraphResultComponents.toArray()[resultIndex];
    if (resultComponent) {
      resultComponent.updateResult(config, result);
    }
  }

  private showRunConfirmationModal(): void {
    if (!this.paragraph) {
      return;
    }

    this.previewCode = this.paragraph.text || '';

    this.nzModalService.confirm({
      nzTitle: 'Run Paragraph?',
      nzContent: this.codePreviewModal,
      nzOkText: 'Run',
      nzCancelText: 'Cancel',
      nzWidth: 600,
      nzOnOk: () => this.runParagraph()
    });
  }
}
