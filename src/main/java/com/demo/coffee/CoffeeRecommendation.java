package com.demo.coffee;

import java.util.List;

/** Structured barista reply. Spring AI derives the JSON schema from this record. */
public record CoffeeRecommendation(
        String name,
        String tagline,
        String temperature,
        int caffeineLevel,
        int prepMinutes,
        String difficulty,
        List<Ingredient> ingredients,
        String whyItMatches,
        List<String> steps,
        String proTip,
        String baristaQuip) {

    public record Ingredient(String item, String amount) {}
}
