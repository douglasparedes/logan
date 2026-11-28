package dev.logan.assistant;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class ExampleUnitTest {
    @Test
    public void packageNamespaceIsValid() {
        assertEquals("dev.logan.assistant", ExampleUnitTest.class.getPackage().getName());
    }
}
