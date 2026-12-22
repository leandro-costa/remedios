package io.github.leandrocosta.remedios.catalog;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

/** CSV da ANVISA: campo entre aspas com quebra de linha não corrompe os registros. */
class AnvisaCsvTest {

    @Test
    void quotedFieldWithLineBreakStaysInTheSameRecord() throws Exception {
        String csv = """
                NOME_PRODUTO;PRINCIPIO_ATIVO;EMPRESA_DETENTORA_REGISTRO;SITUACAO_REGISTRO;CATEGORIA_REGULATORIA
                "DIPIRONA";"DIPIRONA
                MONOIDRATADA";"12345 - LAB \"\"A\"\"";Ativo;GENÉRICO
                AMOXICILINA;AMOXICILINA;LAB B;Ativo;GENÉRICO
                """;
        List<AnvisaCatalog.Product> products = AnvisaCatalog.parse(
                new ByteArrayInputStream(csv.getBytes(StandardCharsets.ISO_8859_1)));
        assertEquals(2, products.size(), products.toString());
        assertEquals("AMOXICILINA", products.get(0).name());
        AnvisaCatalog.Product dipirona = products.get(1);
        assertEquals("DIPIRONA", dipirona.name());
        assertEquals("DIPIRONA MONOIDRATADA", dipirona.substances());
        assertEquals("LAB \"A\"", dipirona.manufacturer());
    }
}
