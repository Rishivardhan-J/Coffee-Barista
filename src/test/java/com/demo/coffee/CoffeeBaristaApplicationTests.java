package com.demo.coffee;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(CoffeeController.class)
class CoffeeBaristaApplicationTests {

    @Autowired MockMvc mvc;
    @MockitoBean BaristaService barista;

    private static final CoffeeRecommendation REC = new CoffeeRecommendation("Silk Board Sipper", "Stuck but caffeinated",
            "iced", 4, 5, "easy", List.of(new CoffeeRecommendation.Ingredient("filter decoction", "60 ml")),
            "Because.", List.of("Mix.", "Pour."), "Chill the glass.", "Namma coffee!");

    @Test
    void validOrderReturnsRecipe() throws Exception {
        when(barista.brew(any())).thenReturn(REC);
        mvc.perform(post("/api/brew").contentType(MediaType.APPLICATION_JSON).content("{\"mood\":\"SLEEPY\",\"temperature\":\"ICED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Silk Board Sipper"));
    }

    @Test
    void invalidMoodIs400() throws Exception {
        mvc.perform(post("/api/brew").contentType(MediaType.APPLICATION_JSON).content("{\"mood\":\"GRUMPY\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("bad_request"));
    }

    @Test
    void longNoteIs400() throws Exception {
        String note = "x".repeat(161);
        mvc.perform(post("/api/brew").contentType(MediaType.APPLICATION_JSON).content("{\"mood\":\"HAPPY\",\"note\":\"" + note + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void serviceFailureIs502() throws Exception {
        when(barista.brew(any())).thenThrow(new IllegalStateException("boom"));
        mvc.perform(post("/api/brew").contentType(MediaType.APPLICATION_JSON).content("{\"mood\":\"HAPPY\"}"))
                .andExpect(status().isBadGateway()).andExpect(jsonPath("$.error").value("upstream_error"));
    }
}
