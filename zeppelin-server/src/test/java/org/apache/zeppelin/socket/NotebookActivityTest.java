/*
 * Licensed to the Apache Software Foundation (ASF) under one or more
 * contributor license agreements.  See the NOTICE file distributed with
 * this work for additional information regarding copyright ownership.
 * The ASF licenses this file to You under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with
 * the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package org.apache.zeppelin.socket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.apache.log4j.Level;
import org.apache.log4j.Logger;
import org.apache.log4j.PatternLayout;
import org.apache.log4j.WriterAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import java.io.StringWriter;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.zeppelin.common.Message;
import org.apache.zeppelin.common.Message.OP;
import org.apache.zeppelin.conf.ZeppelinConfiguration;
import org.apache.zeppelin.interpreter.InterpreterFactory;
import org.apache.zeppelin.interpreter.InterpreterNotFoundException;
import org.apache.zeppelin.interpreter.InterpreterSettingManager;
import org.apache.zeppelin.notebook.AuthorizationService;
import org.apache.zeppelin.notebook.Note;
import org.apache.zeppelin.notebook.Notebook;
import org.apache.zeppelin.service.NotebookService;
import org.apache.zeppelin.ticket.TicketContainer;

class NotebookActivityTest {
  private static final String USER = "notebook-activity-test";
  private final Logger logger = Logger.getLogger("org.apache.zeppelin.socket.NotebookActivity");
  private final StringWriter output = new StringWriter();
  private final WriterAppender appender = new WriterAppender(new PatternLayout("%p %m%n"), output);
  private final NotebookSocket socket = mock(NotebookSocket.class);
  private final AuthorizationService acl = mock(AuthorizationService.class);
  private final NotebookServer server = mock(NotebookServer.class, CALLS_REAL_METHODS);
  private Level previousLevel;
  private Note note;
  private String ticket;

  @BeforeEach
  void setUp() throws Exception {
    previousLevel = logger.getLevel();
    logger.setLevel(Level.INFO);
    logger.addAppender(appender);
    ticket = TicketContainer.instance.getTicket(USER, Set.of("private-role"));
    ZeppelinConfiguration config = mock(ZeppelinConfiguration.class);
    when(config.isZeppelinNotebookCollaborativeModeEnable()).thenReturn(true);
    InterpreterFactory interpreters = mock(InterpreterFactory.class);
    when(interpreters.getInterpreter(any(), any())).thenThrow(new InterpreterNotFoundException());
    note = new Note("/private-note-title", "md", interpreters,
        mock(InterpreterSettingManager.class), null, null, List.of(), config, null);
    Notebook notebook = mock(Notebook.class);
    when(notebook.processNote(eq(note.getId()), any()))
        .thenAnswer(i -> i.getArgument(1, Notebook.NoteProcessor.class).process(note));
    when(notebook.processNote(eq(note.getId()), anyBoolean(), any()))
        .thenAnswer(i -> i.getArgument(2, Notebook.NoteProcessor.class).process(note));
    ConnectionManager connections = mock(ConnectionManager.class);
    when(connections.getAssociatedNoteId(socket)).thenReturn(note.getId());
    NotebookService service = new NotebookService(notebook, acl, config, null);
    server.setNotebook(() -> notebook);
    server.setNotebookService(() -> service);
    server.setZeppelinConfiguration(config);
    server.setConnectionManager(connections);
    when(acl.isReader(eq(note.getId()), anySet())).thenReturn(true);
    when(acl.isWriter(eq(note.getId()), anySet())).thenReturn(true);
  }

  @AfterEach
  void tearDown() {
    logger.removeAppender(appender);
    logger.setLevel(previousLevel);
    appender.close();
    TicketContainer.instance.removeTicket(USER);
  }

  @Test
  void logsOnlyMetadataOfSuccessfulOpensAndEdits() {
    send(new Message(OP.GET_NOTE).put("id", note.getId()).withMsgId("tab42-1"));
    assertEvent(OP.GET_NOTE, null, "tab42-1");
    send(new Message(OP.RELOAD_NOTE).put("id", note.getId()).withMsgId("private-field\nand-more"));
    assertEvent(OP.RELOAD_NOTE, null, null);

    send(new Message(OP.INSERT_PARAGRAPH).put("index", 0));
    String first = note.getParagraph(0).getId();
    assertEvent(OP.INSERT_PARAGRAPH, first, null);
    send(new Message(OP.COMMIT_PARAGRAPH).put("id", first).put("paragraph", "private body")
        .put("title", "private title").put("params", Map.of()).put("config", Map.of()));
    assertEvent(OP.COMMIT_PARAGRAPH, first, null);
    send(new Message(OP.PATCH_PARAGRAPH).put("id", first)
        .put("patch", "@@ -1,7 +1,7 @@\n-private\n+changed\n"));
    assertEvent(OP.PATCH_PARAGRAPH, first, null);
    send(new Message(OP.COPY_PARAGRAPH).put("index", 1).put("paragraph", "private copy")
        .put("title", "private title").put("params", Map.of()).put("config", Map.of()));
    String copied = note.getParagraph(1).getId();
    assertEvent(OP.COPY_PARAGRAPH, copied, null);
    send(new Message(OP.MOVE_PARAGRAPH).put("id", copied).put("index", 0));
    assertEvent(OP.MOVE_PARAGRAPH, copied, null);
    send(new Message(OP.PARAGRAPH_REMOVE).put("id", copied));
    assertEvent(OP.PARAGRAPH_REMOVE, copied, null);
    assertNull(note.getParagraph(copied));
  }

  @Test
  void excludesRejectedRequestsAndHeartbeats() {
    Message invalid = new Message(OP.GET_NOTE).put("id", note.getId());
    invalid.principal = USER;
    invalid.ticket = "invalid-ticket";
    server.onMessage(socket, invalid.toJson());
    when(acl.isReader(eq(note.getId()), anySet())).thenReturn(false);
    send(new Message(OP.GET_NOTE).put("id", note.getId()));
    when(acl.isWriter(eq(note.getId()), anySet())).thenReturn(false);
    send(new Message(OP.COMMIT_PARAGRAPH).put("id", "missing-paragraph"));
    send(new Message(OP.PING));
    assertEquals("", output.toString());
  }

  private void send(Message message) {
    message.principal = USER;
    message.ticket = ticket;
    message.put("noteId", note.getId());
    server.onMessage(socket, message.toJson());
  }

  private void assertEvent(OP op, String paragraphId, String msgId) {
    String[] lines = output.toString().split("\\R");
    assertEquals(1, lines.length, "one audit record per WebSocket action");
    String prefix = "INFO notebook_activity ";
    assertTrue(lines[0].startsWith(prefix), lines[0]);
    JsonObject expected = new JsonObject();
    expected.addProperty("op", op.name());
    expected.addProperty("user", USER);
    expected.addProperty("noteId", note.getId());
    if (paragraphId != null) {
      expected.addProperty("paragraphId", paragraphId);
    }
    if (msgId != null) {
      expected.addProperty("msgId", msgId);
    }
    assertEquals(expected, JsonParser.parseString(lines[0].substring(prefix.length())));
    output.getBuffer().setLength(0);
  }
}
