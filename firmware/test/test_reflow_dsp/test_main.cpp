#include <unity.h>

#include "reflow_dsp.h"

void setUp() {}
void tearDown() {}

void test_reflow_dsp_builds_on_the_host() {
    TEST_ASSERT_TRUE(reflow_dsp::available());
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_reflow_dsp_builds_on_the_host);
    return UNITY_END();
}
