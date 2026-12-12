package com.demo.coffee;

import org.springframework.web.bind.annotation.*;

@RestController
public class CoffeeController {

    private final BaristaService barista;

    public CoffeeController(BaristaService barista) {
        this.barista = barista;
    }

    @PostMapping("/api/brew")
    public CoffeeRecommendation brew(@RequestBody BrewRequest request) {
        return barista.brew(request.normalized());
    }

    /** Legacy endpoint kept for backward compatibility; returns plain text. */
    @GetMapping("/coffee")
    public String recommend(@RequestParam(defaultValue = "sleepy") String mood,
                            @RequestParam(defaultValue = "any") String temperature) {
        BrewRequest req = new BrewRequest(
                BrewRequest.Mood.valueOf(mood.toUpperCase()),
                BrewRequest.Temperature.valueOf(temperature.toUpperCase()),
                null, null, null, null).normalized();
        return BaristaService.toText(barista.brew(req));
    }
}
