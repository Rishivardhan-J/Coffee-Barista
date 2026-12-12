package com.demo.coffee;

/** Customer order. Enum fields act as a whitelist; only {@code note} is free text. */
public record BrewRequest(
        Mood mood,
        Temperature temperature,
        Strength strength,
        Milk milk,
        Sweetness sweetness,
        String note) {

    public static final int MAX_NOTE = 160;

    public enum Mood { SLEEPY, HAPPY, STRESSED, BORED, ENERGETIC, FOCUSED, SAD, ROMANTIC }
    public enum Temperature { HOT, ICED, ANY }
    public enum Strength { MILD, BALANCED, STRONG, ANY }
    public enum Milk { DAIRY, OAT, NONE, ANY }
    public enum Sweetness { NONE, LIGHT, SWEET, ANY }

    /** Applies defaults and sanitises the note. Throws IllegalArgumentException when invalid. */
    public BrewRequest normalized() {
        if (mood == null) throw new IllegalArgumentException("Please pick a mood.");
        String n = note == null ? "" : note.replaceAll("[\\p{Cntrl}&&[^\\n]]", " ").replaceAll("\\s+", " ").trim();
        if (n.length() > MAX_NOTE) throw new IllegalArgumentException("Note must be at most " + MAX_NOTE + " characters.");
        return new BrewRequest(mood,
                temperature == null ? Temperature.ANY : temperature,
                strength == null ? Strength.ANY : strength,
                milk == null ? Milk.ANY : milk,
                sweetness == null ? Sweetness.ANY : sweetness,
                n);
    }
}
