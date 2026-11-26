#include <unity.h>

#include "../../rig/speed_presets.h"

using reflow_rig::SpeedPresets;

void setUp() {}
void tearDown() {}

void requires_a_calibration_for_each_setpoint() {
    SpeedPresets presets;

    for (const int hertz : {3, 4, 6, 8, 10, 12}) {
        TEST_ASSERT_EQUAL_UINT8(0, presets.dutyFor(hertz));
        TEST_ASSERT_TRUE(presets.remember(hertz, hertz + 20));
        TEST_ASSERT_EQUAL_UINT8(hertz + 20, presets.dutyFor(hertz));
    }
    TEST_ASSERT_EQUAL_UINT8(0, presets.dutyFor(5));
}

void rejects_out_of_range_values_and_keeps_the_previous_calibration() {
    SpeedPresets presets;

    TEST_ASSERT_TRUE(presets.remember(8, 30));
    TEST_ASSERT_FALSE(presets.remember(2, 30));
    TEST_ASSERT_FALSE(presets.remember(13, 30));
    TEST_ASSERT_FALSE(presets.remember(8, 0));
    TEST_ASSERT_FALSE(presets.remember(8, 256));
    TEST_ASSERT_EQUAL_UINT8(30, presets.dutyFor(8));
    TEST_ASSERT_EQUAL_UINT8(0, presets.dutyFor(2));
    TEST_ASSERT_EQUAL_UINT8(0, presets.dutyFor(13));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(requires_a_calibration_for_each_setpoint);
    RUN_TEST(rejects_out_of_range_values_and_keeps_the_previous_calibration);
    return UNITY_END();
}
