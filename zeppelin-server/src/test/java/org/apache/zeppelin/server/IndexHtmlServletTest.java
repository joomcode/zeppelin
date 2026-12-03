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
package org.apache.zeppelin.server;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.Path;

import jakarta.servlet.ServletConfig;
import jakarta.servlet.ServletContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.zeppelin.conf.ZeppelinConfiguration;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class IndexHtmlServletTest {
  @ParameterizedTest
  @CsvSource({"/,classic/", "/zeppelin-gcp,classic/", "/zeppelin-gcp/classic,../",
      "/zeppelin-gcp,new/", "/zeppelin-gcp/new,../"})
  void rendersUiLinksAndAddons(String path, String alternate, @TempDir Path temp) throws Exception {
    Path index = temp.resolve("index.html");
    String head = path.endsWith("/classic") ? "<head>" : "<head></head>";
    Files.writeString(index, "<html>" + head + "<body></body></html>");
    ZeppelinConfiguration conf = mock(ZeppelinConfiguration.class);
    when(conf.getHtmlHeadAddon()).thenReturn("<!-- head addon -->");
    when(conf.getHtmlBodyAddon()).thenReturn("<!-- body addon -->");
    ServletContext context = mock(ServletContext.class);
    when(context.getResource("/index.html")).thenReturn(index.toUri().toURL());
    ServletConfig config = mock(ServletConfig.class);
    when(config.getServletContext()).thenReturn(context);
    IndexHtmlServlet servlet = new IndexHtmlServlet(conf, path, alternate);
    servlet.init(config);

    StringWriter output = new StringWriter();
    HttpServletResponse response = mock(HttpServletResponse.class);
    when(response.getWriter()).thenReturn(new PrintWriter(output));
    servlet.doGet(mock(HttpServletRequest.class), response);

    String html = output.toString();
    String base = path.endsWith("/") ? path : path + "/";
    assertThat(html, containsString("<base href=\"" + base + "\">"));
    assertThat(html, containsString("rel=\"alternate\" href=\"" + alternate + "\""));
    assertThat(html, containsString("<!-- head addon -->"));
    assertThat(html, containsString("<!-- body addon -->"));
  }
}
